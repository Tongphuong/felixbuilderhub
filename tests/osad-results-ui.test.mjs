// R2L-GAME-RESULTS (screens): the story box + the loader that keeps the marking screen safe. Made-up kids and stories only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_INFO } from '../src/lib/osad-games/solo.mjs';
import * as R from '../src/lib/osad-results-view.mjs';

const read = (p) => readFileSync(p, 'utf8');
const S = (id, title, best, plays, state) => ({ id, title, best, plays, state });
const story = (over = {}) => ({
  task_id: 't1', story_key: 'L1_Feb_04', title: 'Blue Boat', game_ready: true,
  stations: [S('pic', 'Which picture?', 3, 1, 'passed'), S('boss', 'Boss Battle', 2, 3, 'passed'), S('fix_mem', 'Fix the Story', 0, 2, 'tried'), S('say', 'Say it like the book', 0, 0, 'open')],
  bonus: [{ id: 'rain', title: 'Word Rain', best: 2, plays: 1 }], listens: 12,
  missed: [{ item: 'a', text: 'What floats?', answer: 'a boat' }], video: { status: 'submitted' }, ...over,
});

test('box: rows with icon, English title, 3 stars + spoken label, "n lần"', () => {
  const h = R.storyBoxHtml(story());
  assert.match(h, /🎮 Kết quả game/);
  assert.equal((h.match(/class="gr-row"/g) || []).length, 4);
  assert.match(h, /aria-label="3 trên 3 sao"/); assert.match(h, /aria-label="2 trên 3 sao"/); assert.match(h, /aria-label="0 trên 3 sao"/);
  assert.match(h, /<span class="gr-n" lang="en">Boss Battle<\/span>/);
  assert.match(h, /3 lần/);
  assert.equal((h.match(/<svg/g) || []).length, 9, 'three stars in each of the three played rows');
  assert.match(h, /Chưa chơi/);   // say: open, never played
});

test('box: icons come from GAME_INFO; Wake the Story gets 🌅', () => {
  const h = R.storyBoxHtml(story());
  for (const id of ['pic', 'boss', 'fix_mem', 'say']) assert.ok(h.includes(`>${GAME_INFO[id].icon}<`), id);
  const w = R.storyBoxHtml(story({ stations: [S('say', 'Wake the Story', 0, 0, 'open')] }));
  assert.ok(w.includes('>🌅<')); assert.ok(!w.includes('>🦜<'));
});

test('box: locked = "Chưa mở" (dashed), open = "Chưa chơi" (pink); played-with-no-stars shows 0 stars and the plays', () => {
  const h = R.storyBoxHtml(story({ stations: [S('pic', 'Which picture?', 0, 0, 'open'), S('boss', 'Boss Battle', 0, 0, 'locked'), S('fix_mem', 'Fix the Story', 0, 1, 'tried'), S('say', 'Say it like the book', 0, 0, 'locked')] }));
  assert.equal((h.match(/class="gr-no">Chưa chơi/g) || []).length, 1);
  assert.equal((h.match(/class="gr-lock">Chưa mở/g) || []).length, 2);
  assert.match(h, /aria-label="0 trên 3 sao"[\s\S]*1 lần/);
});

test('box: bonus line only when something was played; 🎧 red under 5; stars label', () => {
  assert.match(R.storyBoxHtml(story()), /Chơi thêm: <span lang="en">Word Rain<\/span> <span role="img" aria-label="2 trên 3 sao">⭐⭐<\/span>/);
  assert.doesNotMatch(R.storyBoxHtml(story({ bonus: [] })), /Chơi thêm/);
  assert.doesNotMatch(R.storyBoxHtml(story({ bonus: [{ id: 'rain', title: 'Word Rain', best: 0, plays: 0 }] })), /Chơi thêm/);
  assert.match(R.storyBoxHtml(story({ listens: 4 })), /class="gr-ear low">🎧 nghe 4 lần/);
  assert.match(R.storyBoxHtml(story({ listens: 5 })), /class="gr-ear">🎧 nghe 5 lần/);
});

test('box: wrong questions as <details> (open only when asked); "Chưa sai câu nào." when played and none; nothing when not played', () => {
  assert.match(R.storyBoxHtml(story()), /<details class="gr-miss"><summary>Câu con từng sai \(1\)<\/summary>/);
  assert.match(R.storyBoxHtml(story(), { open: true }), /<details class="gr-miss" open>/);
  assert.match(R.storyBoxHtml(story()), /<b lang="en">What floats\?<\/b><span>Đáp án: <i lang="en">a boat<\/i>/);
  assert.match(R.storyBoxHtml(story({ missed: [] })), /Chưa sai câu nào\./);
  const none = R.storyBoxHtml(story({ stations: story().stations.map((s) => ({ ...s, best: 0, plays: 0 })), bonus: [], missed: [] }));
  assert.doesNotMatch(none, /Chưa sai câu nào|<details/);
});

test('box: no game and nothing played -> "Truyện này chưa có game."; no game but something played still shows the rows', () => {
  const empty = R.storyBoxHtml(story({ game_ready: false, stations: [], bonus: [], missed: [], listens: 0 }));
  assert.match(empty, /Truyện này chưa có game\./); assert.doesNotMatch(empty, /gr-row/);
  const played = R.storyBoxHtml(story({ game_ready: false }));
  assert.match(played, /gr-row/); assert.doesNotMatch(played, /chưa có game/);
});

test('board flavour: story title heading + video row (Chưa nộp / Chờ chấm / +N💎)', () => {
  const h = (v) => R.storyBoxHtml(story({ video: v }), { heading: 'story', video: true });
  assert.match(h({ status: 'todo' }), /<h3 class="gr-t" lang="en">Blue Boat<\/h3>/);
  assert.match(h({ status: 'todo' }), /🎬 Video<\/span><span class="gr-no">Chưa nộp/);
  assert.match(h({ status: 'submitted' }), /class="gr-wait">Chờ chấm/);
  assert.match(h({ status: 'marked', mark: { diamonds: 15 } }), /class="gr-pill">\+15💎/);
  assert.doesNotMatch(R.storyBoxHtml(story()), /🎬 Video/, 'the marking box has no video row');
});

test('hostile input: names, titles, questions and answers are escaped; odd values never throw', () => {
  const X = '<img src=x onerror=alert(1)>';
  const h = R.storyBoxHtml(story({ title: X, stations: [S('pic', X, 1, 1, 'tried')], bonus: [{ id: 'rain', title: X, best: 1, plays: 1 }], missed: [{ text: X, answer: X }] }), { heading: 'story' });
  assert.ok(!/<img/i.test(h)); assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;'));
  for (const bad of [null, undefined, 5, 'x', [], { stations: 'no', bonus: 7, missed: {}, listens: 'many', video: 3 }, { stations: [null, 5, { id: 1, best: 'z', plays: -4 }] }]) {
    assert.doesNotThrow(() => R.storyBoxHtml(bad), JSON.stringify(bad));
    assert.doesNotMatch(R.storyBoxHtml(bad), /undefined|NaN|object Object|null/);
  }
});

test('answers: only a good answer is "ok"; 404, 500, unreadable, empty, non-JSON and odd shapes are errors', () => {
  const good = { ok: true, student_name: 'Na', stories: [story()] };
  assert.equal(R.classifyAnswer(true, good).status, 'ok');
  assert.equal(R.classifyAnswer(false, { ok: false }).status, 'error');
  assert.equal(R.classifyAnswer(true, { ok: true, unreadable: true, stories: [] }).status, 'error');
  assert.equal(R.classifyAnswer(true, { ok: true, stories: [] }).status, 'error');
  assert.equal(R.classifyAnswer(true, null).status, 'error');
  assert.equal(R.classifyAnswer(true, { ok: true, stories: [{ stations: 'no' }] }).status, 'error');
  assert.equal(R.classifyAnswer(true, { ok: 'yes', stories: [story()] }).status, 'error');
});

test('failure line and loading line are Vietnamese; Thử lại is a 44px button in css', () => {
  assert.match(R.failedBoxHtml(), /Chưa đọc được kết quả game\.[\s\S]*data-gr-retry>Thử lại/);
  assert.match(R.loadingBoxHtml(), /Đang xem kết quả game…/);
  assert.match(read('src/styles/osad-results.css'), /\.gr-retry\{[^}]*min-height:44px/);
  assert.match(read('src/styles/osad-results.css'), /\.gr-miss summary\{min-height:44px/);
});

// ---------- the loader: marking must never wait on it, and a late answer never lands on another kid ----------
const json = (body, ok = true) => ({ ok, json: async () => body });
function rig(over = {}) {
  const gates = {}, asked = [], states = [];
  const fetch = (url) => { asked.push(url); return new Promise((res, rej) => { gates[url] = { res, rej }; }); };
  const loader = R.createResultsLoader({ fetch, onState: (k, s) => states.push([k, s.status, s.stories && s.stories[0].title]), setTimer: () => 0, clearTimer: () => {}, ...over });
  return { loader, gates, asked, states };
}
const okBody = (title) => json({ ok: true, student_name: title, stories: [story({ title })] });

test('loader: show() answers "loading" at once and never throws, whatever the server does', async () => {
  const r = rig();
  r.loader.show('A|t1', 'u1');
  assert.deepEqual(r.states, [['A|t1', 'loading', undefined]]);
  r.gates.u1.rej(new Error('offline')); await new Promise((x) => setTimeout(x, 0));
  assert.equal(r.states.at(-1)[1], 'error');
  for (const bad of [() => { throw new Error('sync'); }, () => Promise.reject(new Error('x')), () => ({ ok: true, json: async () => { throw new Error('bad json'); } })]) {
    const r2 = rig({ fetch: bad });
    assert.doesNotThrow(() => r2.loader.show('K', 'u')); await new Promise((x) => setTimeout(x, 0));
    assert.equal(r2.states.at(-1)[1], 'error');
  }
});

test('loader: a timeout turns a hang into the failure line (and a later answer is ignored)', async () => {
  let fire; const r = rig({ setTimer: (fn) => { fire = fn; return 1; } });
  r.loader.show('A|t1', 'u1'); fire();
  assert.equal(r.states.at(-1)[1], 'error');
  r.gates.u1.res(okBody('Late')); await new Promise((x) => setTimeout(x, 0));
  assert.equal(r.states.at(-1)[1], 'error', 'a settled ask does not flip back');
});

test('loader: a late answer for kid A is dropped once kid B is wanted (red proof target: the "want" guard)', async () => {
  const r = rig();
  r.loader.show('A|t1', 'uA');
  r.loader.show('B|t1', 'uB');
  r.gates.uB.res(okBody('Story B')); await new Promise((x) => setTimeout(x, 0));
  r.gates.uA.res(okBody('Story A')); await new Promise((x) => setTimeout(x, 0));
  assert.ok(!r.states.some(([k, s, t]) => k === 'A|t1' && s === 'ok'), 'A was never shown after B was wanted');
  assert.deepEqual(r.states.at(-1), ['B|t1', 'ok', 'Story B']);
  assert.ok(r.loader.cached('A|t1'), 'A\'s good answer is kept under its own key for later');
});

test('loader: A slow, B shown from the cache: the late A answer is dropped; going back to A shows the cached answer without asking again', async () => {
  const r = rig();
  r.loader.show('B|t1', 'uB'); r.gates.uB.res(okBody('Story B')); await new Promise((x) => setTimeout(x, 0));
  r.loader.show('A|t1', 'uA');
  r.loader.show('B|t1', 'uB');   // back to B (cached)
  assert.deepEqual(r.states.at(-1), ['B|t1', 'ok', 'Story B']);
  r.gates.uA.res(okBody('Story A')); await new Promise((x) => setTimeout(x, 0));
  assert.deepEqual(r.states.at(-1), ['B|t1', 'ok', 'Story B']);
  r.loader.show('A|t1', 'uA');
  assert.deepEqual(r.states.at(-1), ['A|t1', 'ok', 'Story A']);
  assert.deepEqual(r.asked, ['uB', 'uA'], 'no second request for A or B');
});

test('loader: a re-draw does not restart the ask or flip the failure line; only force (Thử lại) asks again', async () => {
  const r = rig();
  r.loader.show('A|t1', 'u1'); r.loader.show('A|t1', 'u1');
  assert.equal(r.asked.length, 1);
  r.gates.u1.res(json({ ok: false }, false)); await new Promise((x) => setTimeout(x, 0));
  const n = r.states.length;
  r.loader.show('A|t1', 'u1');
  assert.equal(r.asked.length, 1); assert.equal(r.states.length, n);
  r.loader.show('A|t1', 'u1', { force: true });
  assert.equal(r.asked.length, 2); assert.equal(r.states.at(-1)[1], 'loading');
  r.gates.u1.res(okBody('Fixed')); await new Promise((x) => setTimeout(x, 0));
  assert.deepEqual(r.states.at(-1), ['A|t1', 'ok', 'Fixed']);
  r.loader.show('A|t1', 'u1');
  assert.equal(r.asked.length, 2, 'ok answer kept');
});

test('loader: clear() makes every pending answer a no-show', async () => {
  const r = rig();
  r.loader.show('A|t1', 'u1'); r.loader.clear();
  r.gates.u1.res(okBody('Late')); await new Promise((x) => setTimeout(x, 0));
  assert.equal(r.states.at(-1)[1], 'loading');
});

// ---------- marking page wiring: the box is outside the video, never awaited ----------
test('marking page: the box sits after the video tip and before Tặng kim cương; the results code never touches video, 💎 or note', () => {
  const src = read('src/pages/admin/classes.astro');
  const tip = src.indexOf('class="hwm__tip"'), box = src.indexOf('id="hwm-results"'), panel = src.indexOf('id="hwm-panel"');
  assert.ok(tip > 0 && tip < box && box < panel, 'order: tip, box, panel');
  const from = src.indexOf('"Kết quả game" box (spec 3.2)'), to = src.indexOf('resultsBox.addEventListener');
  const mine = src.slice(from, to);
  assert.ok(mine.length > 200);
  assert.doesNotMatch(mine, /hwm-vid|hwm-note|hwm-save|hwm\.d\b|hwm-quick|\.play\(|\.load\(/, 'no video, 💎, note or Save access');
  assert.doesNotMatch(mine, /await /, 'nothing in the results code awaits (marking never waits for it)');
  assert.match(src, /renderQuick\(\);\n      showResults\(row\);/, 'asked only after the 💎 buttons are drawn');
  assert.match(src, /hideResults\(\);\n        return;/);
});

test('css: the story box matches the approved classes and the page imports it', () => {
  const css = read('src/styles/osad-results.css');
  for (const c of ['.gr{', '.gr-h{', '.gr-ear.low', '.gr-row{', '.gr-stars', '.gr-p{', '.gr-no', '.gr-lock', '.gr-extra', '.gr-none', '.gr-miss', '.gr-q', '.kv-v']) assert.ok(css.includes(c), c);
  assert.match(read('src/pages/admin/classes.astro'), /import '\.\.\/\.\.\/styles\/osad-results\.css';/);
});

// ---------- one kid, TWO stories in the same week (every Level 1 kid): the key is kid AND story ----------
test('key: the same kid with two stories has two keys; the marking page builds its key with the task', () => {
  assert.notEqual(R.resultsKey('AN-1', 't1'), R.resultsKey('AN-1', 't2'));
  assert.equal(R.resultsKey('AN-1', 't1'), 'AN-1|t1');
  const src = read('src/pages/admin/classes.astro');
  assert.match(src, /const resultsKey = \(row: MarkRow\) => resultsKeyOf\(row\.code, row\.task_id\);/);
  assert.match(src, /task=\$\{encodeURIComponent\(String\(row\.task_id\)\)\}/, 'the request names the story too');
});

test('loader: story 1 then story 2 of the same kid each show their own results, also when story 1 answers late', async () => {
  const r = rig();
  const k1 = R.resultsKey('AN-1', 't1'), k2 = R.resultsKey('AN-1', 't2');
  r.loader.show(k1, 'u1'); r.loader.show(k2, 'u2');
  r.gates.u2.res(okBody('Story Two')); await new Promise((x) => setTimeout(x, 0));
  r.gates.u1.res(okBody('Story One')); await new Promise((x) => setTimeout(x, 0));
  assert.deepEqual(r.states.at(-1), [k2, 'ok', 'Story Two'], 'story 2 still shows story 2');
  r.loader.show(k1, 'u1');
  assert.deepEqual(r.states.at(-1), [k1, 'ok', 'Story One'], 'story 1 shows its own (kept) answer');
  assert.deepEqual(r.asked, ['u1', 'u2']);
});

test('css: a very long word in a story title cannot widen the box', () => {
  assert.match(read('src/styles/osad-results.css'), /\.gr-t\{[^}]*min-width:0;overflow-wrap:anywhere/);
});
